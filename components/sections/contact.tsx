"use client";

import { ArrowUpRight } from "lucide-react";

import { CreativeOrbit } from "@/components/sections/creative-orbit";
import { buttonVariants } from "@/components/ui/button";
import type { OrbitData } from "@/lib/creative-orbit";
import { fetchPublishedCms, useLoader } from "@/lib/use-api";
import layout from "@/components/site-layout.module.css";
import styles from "./contact.module.css";

const loadOrbit = () => fetchPublishedCms<OrbitData>("/api/creative-orbit");

export function Contact() {
  const { data } = useLoader(loadOrbit);
  return (
    <section
      id="contact"
      aria-labelledby="contact-heading"
      className={`${layout.section} ${styles.section} scroll-mt-16 font-sans`}
      data-orbit-active={Boolean(data?.settings.enabled && data.images.length > 1) || undefined}
    >
      {data && <CreativeOrbit {...data} immersive />}
      <div className={`${layout.content} ${styles.copy}`}>
        <header className={styles.closing}>
          <p className={`${layout.eyebrow} ${styles.eyebrow}`}>LET&apos;S CONNECT</p>
          <h2 id="contact-heading" className={`${layout.title} font-heading font-bold`}>
            Let&apos;s discuss <span className={styles.accent}>your project.</span>
          </h2>
          <p className={layout.intro}>
            Tell us what you have in mind, and let&apos;s explore how we can bring it to life.
          </p>
          <a href="#work-with-us" className={buttonVariants({ size: "lg", className: styles.cta })}>
            Start a conversation <ArrowUpRight aria-hidden="true" />
          </a>
        </header>
      </div>
    </section>
  );
}
