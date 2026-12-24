/** Место от браузерного движка — для телефонов без служб Google (lib/fix). Пока не спросили, здесь ничего нет. */
import { useEngineAsk } from "../../lib/fix";

export function EngineLocator() {
  const ask = useEngineAsk(s => s.ask);
  if (!ask) return null;
  // Движок подгружается, только когда понадобился: таких телефонов единицы, а запуск он замедлил бы всем.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Engine } = require("./Engine") as typeof import("./Engine");
  return <Engine key={ask.id} ask={ask} />;
}
