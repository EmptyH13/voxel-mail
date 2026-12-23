"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "new-mail-sound";
const NOTES = [659.25, 987.77];

function chime(context: AudioContext) {
  NOTES.forEach((frequency, index) => {
    const start = context.currentTime + index * 0.13;
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.type = "square";
    oscillator.frequency.value = frequency;
    volume.gain.setValueAtTime(0.05, start);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
    oscillator.connect(volume).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.3);
  });
}

function readPreference(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function useMailAlert() {
  const [sound, setSound] = useState(true);
  const audio = useRef<AudioContext | null>(null);
  const unread = useRef(0);
  const title = useRef("");

  useEffect(() => {
    setSound(readPreference());
    title.current = document.title;
    const clear = () => {
      if (document.visibilityState !== "visible") return;
      unread.current = 0;
      document.title = title.current;
    };
    document.addEventListener("visibilitychange", clear);
    return () => {
      document.removeEventListener("visibilitychange", clear);
      document.title = title.current;
      void audio.current?.close();
      audio.current = null;
    };
  }, []);

  const play = useCallback(async () => {
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      chime(audio.current);
    } catch {
      // The browser blocks sound until the visitor touches the page.
    }
  }, []);

  const alertMail = useCallback(
    (count: number) => {
      if (sound) void play();
      if (document.visibilityState === "visible") return;
      unread.current += count;
      document.title = `(${unread.current}) ${title.current}`;
    },
    [sound, play],
  );

  const toggleSound = useCallback(() => {
    const next = !sound;
    setSound(next);
    if (next) void play();
    try {
      localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
    } catch {
      // Without storage the choice lasts until the page is closed.
    }
  }, [sound, play]);

  return { sound, toggleSound, alertMail };
}
