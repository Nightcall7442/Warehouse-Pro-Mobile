/** Шрифт, положенный в приложение: Metro отдаёт его номер, expo-font читает по нему файл. */
declare module "*.ttf" {
  const font: number;
  export default font;
}
