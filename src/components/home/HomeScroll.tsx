/** Каркас главной: полоса стоит, под ней прокрутка; один на все роли. */
import React, { useRef } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";
import type { QueryKey } from "@tanstack/react-query";
import { useThemeColors } from "../../store/theme";
import { Spacing } from "../../theme";
import { usePullQueries } from "../../hooks/usePullRefresh";
import { useRefreshOnFocus } from "../../hooks/useRefreshOnFocus";
import { useScrollTopOnFocus } from "../../hooks/useScrollTopOnFocus";
import { Announcements } from "../Announcements";
import { TrackGapNote } from "../gps/TrackGapNote";
import { SCREEN_END } from "../kit/sizes";
import { useScrollBar } from "../../hooks/useScrollBar";
import { Hello, HomeBar } from "./HomeBar";
import { UpdateReady } from "./UpdateReady";

export function HomeScroll({ title, keys, children }: {
  title: string;
  /** Что перечитать, когда потянули вниз или вернулись на вкладку. */
  keys: readonly QueryKey[];
  children: React.ReactNode;
}) {
  const colors = useThemeColors();
  const list = useRef<Animated.ScrollView>(null);
  const { y, onScroll } = useScrollBar();
  const { control } = usePullQueries(keys);
  useScrollTopOnFocus(list);
  useRefreshOnFocus(keys);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg.primary }}>
      <HomeBar title={title} y={y} />
      <Animated.ScrollView
        ref={list} onScroll={onScroll} scrollEventThrottle={16} refreshControl={control} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: Spacing.lg, paddingHorizontal: Spacing.lg, paddingBottom: SCREEN_END }}
      >
        <Hello />
        {/* Объявления платформы — всем ролям, под шапкой (components/Announcements). */}
        <Announcements />
        <UpdateReady />
        <TrackGapNote />
        {children}
      </Animated.ScrollView>
    </View>
  );
}
