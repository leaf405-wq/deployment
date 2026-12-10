export type Quote = {
  id: string;
  name: string;
  symbol: string;
  venue: string;
  group: string;
  featured: boolean;
  seal: string;
  flag: string;
  digits: number;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  prev: number | null;
  volume: number | null;
  amount: number | null;
  oi: number | null;
  time: string | null;
  spark: number[];
  source: string;
};

export type Group = {
  id: string;
  title: string;
  nav?: string;
  sign: string;
  note: string;
  refreshSec: number;
  session: string;
};

export type Headline = {
  id: string;
  title: string;
  source: string;
  url: string | null;
  time: number | null;
};

export type Board = {
  now: number;
  refreshed: {
    fast: number | null;
    world: number | null;
    futures: number | null;
    minute: number | null;
  };
  errors: string[];
  groups: Group[];
  quotes: Quote[];
  headlines?: Headline[];
  notice?: string;
};

export type Tone = "up" | "down" | "flat" | "wait";

export type SortMode = "shelf" | "up" | "down";
