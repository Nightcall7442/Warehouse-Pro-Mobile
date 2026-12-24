import { Platform } from 'react-native';

interface Store {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
}

/**
 * Одну запись держать в памяти, пока приложение открыто.
 *
 * Android расшифровывает её заново на каждое чтение. На дешёвом телефоне это
 * десятки миллисекунд, а ключ входа нужен каждому запросу: главная ждала его
 * восемь раз подряд. Записали или стёрли — прочитаем снова; пустое и неудачу
 * не запоминаем, в следующий раз может получиться.
 */
export function remembering(store: Store, name: string): Store {
  let known: Promise<string | null> | null = null;
  return {
    getItemAsync: key => {
      if (key !== name) return store.getItemAsync(key);
      if (known) return known;
      const read = store.getItemAsync(key);
      const forget = () => { if (known === read) known = null; };
      known = read;
      read.then(value => { if (value == null) forget(); }, forget);
      return read;
    },
    setItemAsync: async (key, value) => {
      try { await store.setItemAsync(key, value); } finally { if (key === name) known = null; }
    },
    deleteItemAsync: async key => {
      try { await store.deleteItemAsync(key); } finally { if (key === name) known = null; }
    },
  };
}

// Единый SecureStore для всего приложения
// Web: sessionStorage (cleared on tab close) — safer than localStorage against XSS
// Native: expo-secure-store (hardware-backed keychain)
export const SecureStore: Store = Platform.OS === 'web'
  ? {
      getItemAsync: async (key: string): Promise<string | null> => {
        try {
          return sessionStorage.getItem(key);
        } catch {
          return null;
        }
      },
      setItemAsync: async (key: string, value: string): Promise<void> => {
        try {
          sessionStorage.setItem(key, value);
        } catch (e) {
          if (__DEV__) console.error('SecureStore.setItemAsync failed:', e);
        }
      },
      deleteItemAsync: async (key: string): Promise<void> => {
        try {
          sessionStorage.removeItem(key);
        } catch (e) {
          if (__DEV__) console.error('SecureStore.deleteItemAsync failed:', e);
        }
      },
    }
  // На iPhone чтение и так мгновенное — там всё идёт прямо в хранилище.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  : Platform.OS === 'android' ? remembering(require('expo-secure-store') as Store, 'session_token')
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  : (require('expo-secure-store') as Store);
