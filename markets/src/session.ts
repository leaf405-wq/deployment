function shanghaiParts(now: Date) {
  const bag: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)) {
    bag[part.type] = part.value;
  }
  const minutes = Number(bag.hour) * 60 + Number(bag.minute);
  const weekend = bag.weekday === "Sat" || bag.weekday === "Sun";
  return { minutes, weekend, weekday: bag.weekday };
}

function between(minutes: number, sh: number, sm: number, eh: number, em: number) {
  return minutes >= sh * 60 + sm && minutes < eh * 60 + em;
}

export function shanghaiClock(now: Date): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now);
}

export function sessionLabel(kind: string, now: Date): { text: string; open: boolean } {
  const { minutes, weekend, weekday } = shanghaiParts(now);
  if (kind === "crypto") return { text: "全天开着", open: true };
  if (kind === "mixed") return { text: "各地时钟不一样", open: !weekend };
  if (kind === "fx") {
    return weekend
      ? { text: "周末，汇市很安静", open: false }
      : { text: "工作日几乎全天", open: true };
  }
  if (kind === "global") {
    return weekend
      ? { text: "周末，外盘看品种", open: false }
      : { text: "外盘多半在交易", open: true };
  }
  if (weekend && kind !== "cnfut") return { text: "周末休市", open: false };

  if (kind === "cn") {
    if (between(minutes, 9, 30, 11, 30) || between(minutes, 13, 0, 15, 0)) {
      return { text: "交易中", open: true };
    }
    if (between(minutes, 11, 30, 13, 0)) return { text: "午间休市", open: false };
    return { text: "已收盘", open: false };
  }

  if (kind === "hk") {
    if (between(minutes, 9, 30, 12, 0) || between(minutes, 13, 0, 16, 0)) {
      return { text: "交易中", open: true };
    }
    if (between(minutes, 12, 0, 13, 0)) return { text: "午间休市", open: false };
    return { text: "已收盘", open: false };
  }

  if (kind === "us") {
    const open = between(minutes, 22, 30, 24, 0) || between(minutes, 0, 0, 5, 0);
    return open ? { text: "美股交易中", open: true } : { text: "美股已收盘", open: false };
  }

  if (kind === "eu") {
    const open = between(minutes, 16, 0, 24, 0) || between(minutes, 0, 0, 0, 30);
    return open ? { text: "欧洲交易中", open: true } : { text: "欧洲已收盘", open: false };
  }

  if (kind === "cnfut") {
    if (weekend && !(weekday === "Sat" && between(minutes, 0, 0, 2, 30))) {
      return { text: "周末休市", open: false };
    }
    if (between(minutes, 9, 0, 11, 30) || between(minutes, 13, 30, 15, 0)) {
      return { text: "日盘", open: true };
    }
    if (between(minutes, 21, 0, 24, 0) || (weekday === "Sat" && between(minutes, 0, 0, 2, 30))) {
      return { text: "夜盘", open: true };
    }
    if (between(minutes, 0, 0, 2, 30)) return { text: "夜盘", open: true };
    return { text: "休息", open: false };
  }

  return { text: "看报价时间", open: false };
}
