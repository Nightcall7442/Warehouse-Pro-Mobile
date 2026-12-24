import { useEffect, useState } from "react";
import NetInfo from "@react-native-community/netinfo";

/** В лифте и между вышками связь пропадает на секунду. Полоса, выскочившая на эту секунду, дёргает весь экран вниз и обратно. */
const BLINK_MS = 2500;

/** Связи нет — и не на миг. */
export function useNoConnection(): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = NetInfo.addEventListener(({ isConnected }) => {
      if (isConnected === false) { timer ??= setTimeout(() => setGone(true), BLINK_MS); return; }
      clearTimeout(timer);
      timer = undefined;
      setGone(false);
    });
    return () => { stop(); clearTimeout(timer); };
  }, []);
  return gone;
}
