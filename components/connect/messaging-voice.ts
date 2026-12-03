"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useVoiceMessage(onFile:(file:File)=>void,onError:(error:string)=>void) {
  const recorder=useRef<MediaRecorder|null>(null);
  const stream=useRef<MediaStream|null>(null);
  const discarded=useRef(false);
  const timer=useRef<ReturnType<typeof setInterval>|undefined>(undefined);
  const opening=useRef(0);
  const [recording,setRecording]=useState(false);
  const [seconds,setSeconds]=useState(0);
  const [supported,setSupported]=useState(false);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>setSupported(typeof MediaRecorder!=="undefined"&&Boolean(navigator.mediaDevices?.getUserMedia)));
    return()=>cancelAnimationFrame(frame);
  },[]);
  const release=useCallback(()=>{clearInterval(timer.current);stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;},[]);
  useEffect(()=>()=>{
    opening.current++;discarded.current=true;
    if(recorder.current?.state==="recording")recorder.current.stop();
    release();
  },[release]);
  function stop(){if(recorder.current?.state==="recording")recorder.current.stop();}
  function cancel(){opening.current++;discarded.current=true;stop();release();setRecording(false);}
  async function start(){
    if(recorder.current?.state==="recording")return;
    const intent=++opening.current;
    try {
      const input=await navigator.mediaDevices.getUserMedia({audio:true});
      if(intent!==opening.current){input.getTracks().forEach(track=>track.stop());return;}
      stream.current=input;
      const mimeType=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(type=>MediaRecorder.isTypeSupported(type));
      const current=new MediaRecorder(input,mimeType?{mimeType,audioBitsPerSecond:64000}:undefined);
      recorder.current=current;discarded.current=false;
      const chunks:Blob[]=[];
      current.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      current.onerror=()=>{discarded.current=true;release();setRecording(false);onError("The recording couldn’t be saved.");};
      current.onstop=()=>{
        release();if(intent!==opening.current)return;
        setRecording(false);
        if(discarded.current||!chunks.length)return;
        const mime=(current.mimeType||chunks[0].type).split(";")[0];
        const extension=({"audio/webm":"webm","audio/mp4":"m4a","audio/ogg":"ogg"} as Record<string,string>)[mime];
        if(!extension){onError("This browser’s recording format isn’t supported.");return;}
        onFile(new File(chunks,`voice-message.${extension}`,{type:mime}));
      };
      current.start(500);setRecording(true);setSeconds(0);
      const start=Date.now();timer.current=setInterval(()=>{
        const duration=Math.floor((Date.now()-start)/1000);setSeconds(duration);
        if(duration>=120 && current.state==="recording")current.stop();
      },250);
    } catch{
      release();setRecording(false);onError("Microphone unavailable. Check your browser permissions.");
    }
  }
  return {supported,recording,seconds,start,stop,cancel};
}
