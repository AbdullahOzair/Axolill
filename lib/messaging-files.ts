import "server-only";
import { matchesCmsImageType } from "@/lib/cms-image";

export const messageFileLimit = 12 * 1024 * 1024;
export async function messageFileType(file: File) {
  const bytes = new Uint8Array(await file.slice(0,32).arrayBuffer());
  const prefix = new TextDecoder().decode(bytes);
  const mime = file.type.split(";")[0].toLowerCase();
  if (["image/jpeg","image/png","image/webp","image/gif"].includes(mime) && await matchesCmsImageType(file)) return mime;
  if (mime === "application/pdf" && prefix.startsWith("%PDF-")) return mime;
  if (/^application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)$/.test(mime) && prefix.startsWith("PK\x03\x04")) return mime;
  if (mime === "audio/webm" && [0x1a,0x45,0xdf,0xa3].every((byte,i)=>bytes[i]===byte)) return mime;
  if (mime === "audio/ogg" && prefix.startsWith("OggS")) return mime;
  if (mime === "audio/mp4" && prefix.slice(4,8)==="ftyp") return mime;
  if (mime === "audio/wav" && prefix.startsWith("RIFF") && prefix.slice(8,12)==="WAVE") return mime;
  return null;
}
