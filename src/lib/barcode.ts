import type { BarcodeSettings } from "expo-camera";

/** Коды, какими метят товар. QR здесь нет: на упаковке он ведёт на сайт, а не к товару. */
export const PRODUCT_CODES: BarcodeSettings = { barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39"] };

/**
 * Код в том виде, в каком его сравнивают.
 *
 * Один и тот же код записывают по-разному: в прайсе поставщика он стоит с
 * нулём впереди, iPhone этот ноль отбрасывает, Excel при загрузке каталога
 * теряет. Поэтому длинные коды сравниваются без нулей в начале. Короткие — как
 * есть: «001» и «01» у склада бывают разными товарами.
 */
export function barcodeKey(code: string): string {
  const plain = code.trim().toLowerCase();
  const bare = plain.replace(/^0+/, "");
  return /^\d{7,}$/.test(bare) ? bare : plain;
}
