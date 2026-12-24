/** Знак программы — тот же, что на значке приложения (assets/brand/app-icon.svg). */
import React from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Polygon, Rect, Stop } from "react-native-svg";

/** Четыре ленты буквы W: вниз — светлые, вверх — мятные. */
const DOWN = ["2,24 18,24 38,80 22,80", "42,42 58,42 78,80 62,80"];
const UP = ["22,80 38,80 58,42 42,42", "62,80 78,80 98,24 82,24"];
const DOT = "#fbbf24";

export const BrandMark = React.memo(function BrandMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Defs>
        <LinearGradient id="wpPlate" x1="0" y1="0" x2="0.6" y2="1"><Stop offset="0" stopColor="#0d9488" /><Stop offset="1" stopColor="#0f5e57" /></LinearGradient>
        <LinearGradient id="wpDown" x1="0" y1="0" x2="0.35" y2="1"><Stop offset="0" stopColor="#ffffff" /><Stop offset="1" stopColor="#bdf5ec" /></LinearGradient>
        <LinearGradient id="wpUp" x1="0" y1="1" x2="0.35" y2="0"><Stop offset="0" stopColor="#8ceadd" /><Stop offset="1" stopColor="#d9fbf5" /></LinearGradient>
      </Defs>
      <Rect width={512} height={512} rx={112} fill="url(#wpPlate)" />
      <G transform="translate(56,88) scale(4)">
        {DOWN.map(points => <Polygon key={points} points={points} fill="url(#wpDown)" />)}
        {UP.map(points => <Polygon key={points} points={points} fill="url(#wpUp)" />)}
        <Circle cx={90} cy={12} r={5.5} fill={DOT} />
      </G>
    </Svg>
  );
});

/** Та же буква без плитки — тихим рисунком на плашке; точка остаётся золотой. */
export const BrandLines = React.memo(function BrandLines({ height, color }: { height: number; color: string }) {
  const box = { width: height / 0.84, height, viewBox: "0 0 100 84" };
  return (
    <View style={{ width: box.width, height }}>
      {/* Прозрачен рисунок целиком: у каждой ленты своя — и на стыках проступали бы треугольники. */}
      <View style={{ opacity: 0.08 }}><Svg {...box}>{[...DOWN, ...UP].map(points => <Polygon key={points} points={points} fill={color} />)}</Svg></View>
      <View style={{ position: "absolute", top: 0, left: 0 }}><Svg {...box}><Circle cx={90} cy={12} r={5.5} fill={DOT} fillOpacity={0.8} /></Svg></View>
    </View>
  );
});
