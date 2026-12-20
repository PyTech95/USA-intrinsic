import React from "react";
import { Headset, MapPin } from "lucide-react";
import { C } from "../ai/AiGraphics";

// Block artwork for the city pages, in the same vocabulary as the Managed IT hero mosaic:
// flat rectangles in the brand blues with one gold accent, and large serif letters.
// Each entry is [x, y, width, height, fill, opacity] on a 100 x 100 canvas.
const DEEP = "#0a2f70";
const SKYLINES = {
  // A cluster of towers: tall slab, stepped tower with a gold mast, lower blocks toward the water.
  boston: {
    letters: "BOS", lettersX: 44, lettersY: 66, lettersSize: 34,
    back: [[0, 0, 100, 100, C.navy, 1], [50, 0, 50, 62, C.royal, 1], [0, 84, 100, 16, DEEP, 1]],
    front: [
      [8, 60, 13, 40, C.royal, 0.95], [23, 40, 13, 60, C.sky, 0.85], [38, 54, 9, 46, C.pale, 0.45],
      [49, 30, 15, 70, DEEP, 1], [52.5, 22, 8, 8, DEEP, 1], [55.6, 8, 1.8, 14, C.gold, 1],
      [66, 50, 13, 50, C.pale, 0.9], [81, 62, 13, 38, C.sage, 0.95], [30, 74, 24, 26, C.royal, 0.9],
      [72, 78, 22, 22, C.sky, 0.55],
    ],
  },
  // Low, wide blocks with a stepped dome in the centre and one tall, thin shaft.
  "washington-dc": {
    letters: "DC", lettersX: 47, lettersY: 78, lettersSize: 58,
    back: [[0, 0, 100, 100, C.navy, 1], [0, 0, 46, 54, C.royal, 1], [0, 86, 100, 14, DEEP, 1]],
    front: [
      [6, 66, 24, 34, C.sky, 0.8], [30, 58, 34, 42, C.pale, 0.92], [38, 48, 18, 10, C.sky, 0.95],
      [42.5, 40, 9, 8, C.pale, 0.92], [46.1, 30, 1.8, 10, C.gold, 1], [64, 66, 22, 34, C.royal, 0.95],
      [84.5, 14, 3.4, 86, C.pale, 0.85], [90, 72, 10, 28, C.sage, 0.95], [12, 80, 40, 6, DEEP, 0.55],
    ],
  },
  // Lower Manhattan: dense, tall towers of different heights with one gold spire.
  "new-york": {
    letters: "NYC", lettersX: 46, lettersY: 70, lettersSize: 32,
    back: [[0, 0, 100, 100, C.navy, 1], [0, 0, 58, 46, C.royal, 1], [0, 88, 100, 12, DEEP, 1]],
    front: [
      [4, 52, 10, 48, C.sky, 0.8], [15, 34, 11, 66, C.pale, 0.9], [27, 46, 9, 54, C.royal, 0.95],
      [37, 18, 12, 82, DEEP, 1], [41.2, 6, 1.8, 12, C.gold, 1], [50, 40, 10, 60, C.sky, 0.85],
      [61, 28, 12, 72, C.pale, 0.88], [74, 56, 10, 44, C.sage, 0.95], [85, 44, 11, 56, C.royal, 0.9],
      [20, 80, 30, 20, C.royal, 0.85],
    ],
  },
  // Low brick mills and a water tower: wide, stepped blocks.
  "new-jersey": {
    letters: "NJ", lettersX: 50, lettersY: 74, lettersSize: 52,
    back: [[0, 0, 100, 100, C.navy, 1], [44, 0, 56, 50, C.royal, 1], [0, 86, 100, 14, DEEP, 1]],
    front: [
      [5, 62, 26, 38, C.pale, 0.9], [9, 54, 6, 8, C.pale, 0.9], [31, 48, 22, 52, C.sky, 0.82],
      [36, 40, 4, 8, C.sky, 0.82], [55, 58, 22, 42, C.royal, 0.95], [79, 36, 14, 64, C.sage, 0.95],
      [83, 26, 6, 10, C.pale, 0.85], [85.6, 14, 1.8, 12, C.gold, 1], [16, 82, 44, 6, DEEP, 0.55],
    ],
  },
  // The falls and the mill district: a tall block beside a step of falling water.
  "paterson-nj": {
    letters: "PAT", lettersX: 48, lettersY: 70, lettersSize: 34,
    back: [[0, 0, 100, 100, C.navy, 1], [0, 0, 40, 60, C.royal, 1], [0, 88, 100, 12, DEEP, 1]],
    front: [
      [6, 58, 22, 42, C.sage, 0.95], [10, 48, 6, 10, C.sage, 0.95], [30, 30, 14, 70, C.pale, 0.9],
      [46, 52, 4, 36, C.sky, 0.9], [51, 60, 4, 28, C.sky, 0.75], [56, 68, 4, 20, C.sky, 0.6],
      [62, 44, 16, 56, C.royal, 0.95], [80, 56, 14, 44, C.pale, 0.85], [69.1, 30, 1.8, 14, C.gold, 1],
    ],
  },
  // Rising bars of different heights, like a price range chart.
  pricing: {
    letters: "$", lettersX: 26, lettersY: 44, lettersSize: 40,
    back: [[0, 0, 100, 100, C.navy, 1], [52, 0, 48, 56, C.royal, 1], [0, 90, 100, 10, DEEP, 1]],
    front: [
      [44, 64, 10, 26, C.pale, 0.9], [57, 50, 10, 40, C.sky, 0.85], [70, 36, 10, 54, C.royal, 0.95],
      [83, 20, 10, 70, C.pale, 0.9], [87.1, 8, 1.8, 12, C.gold, 1], [10, 70, 28, 20, C.sage, 0.9],
      [44, 60, 49, 1.5, C.gold, 0.7],
    ],
  },
  // A courthouse front: a pediment over evenly spaced columns.
  "law-firms": {
    letters: "LAW", lettersX: 50, lettersY: 92, lettersSize: 22,
    back: [[0, 0, 100, 100, C.navy, 1], [0, 0, 100, 30, C.royal, 1], [0, 94, 100, 6, DEEP, 1]],
    front: [
      [14, 34, 72, 8, C.pale, 0.92], [24, 26, 52, 8, C.pale, 0.8], [38, 20, 24, 6, C.pale, 0.7],
      [49.1, 8, 1.8, 12, C.gold, 1], [18, 44, 7, 32, C.sky, 0.9], [33, 44, 7, 32, C.sky, 0.9],
      [46.5, 44, 7, 32, C.sky, 0.9], [60, 44, 7, 32, C.sky, 0.9], [75, 44, 7, 32, C.sky, 0.9],
      [12, 76, 76, 6, C.pale, 0.92],
    ],
  },
};

export const CitySkyline = ({ city, className = "" }) => {
  const art = SKYLINES[city] || SKYLINES.boston;
  const rect = ([x, y, w, h, fill, o], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={fill} fillOpacity={o} />;
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={`ai-mosaic ${className}`} aria-hidden="true" data-testid={`city-skyline-${city}`}>
      {art.back.map(rect)}
      {art.front.map(rect)}
      <text x={art.lettersX} y={art.lettersY} textAnchor="middle" className="ai-letters" fill={C.pale} fillOpacity="0.5" style={{ fontSize: art.lettersSize }}>{art.letters}</text>
    </svg>
  );
};

// Remote and onsite coverage: two cards over a block background.
export const CoverageArt = ({ remote, onsite, className = "" }) => (
  <div className={`relative ${className}`} data-testid="location-coverage-art">
    <span className="absolute top-0 bottom-0 right-0 w-[70%]" style={{ background: C.pale }} />
    <span className="absolute top-0 right-0 w-[24%] h-[44%]" style={{ background: C.navy }} />
    <span className="absolute bottom-0 right-[24%] w-[20%] h-[26%]" style={{ background: C.sky, opacity: 0.75 }} />
    <span className="absolute bottom-0 right-0 w-[24%] h-[16%]" style={{ background: C.sage }} />
    <span className="absolute top-[9%] left-[3%] w-[5px] h-[26%]" style={{ background: C.gold }} />
    <div className="relative h-full flex flex-col justify-center gap-5 py-10 pl-[9%] pr-[12%]">
      <div className="bg-white p-6 sm:p-7 flex items-center gap-5 w-[86%] shadow-[0_30px_60px_-36px_rgba(0,30,90,0.55)]" data-testid="location-coverage-remote">
        <span className="ai-icon-tile"><Headset size={24} strokeWidth={1.75} /></span>
        <div><p className="font-serif text-[32px] leading-none" style={{ color: C.navy }}>24/7</p><p data-type-role="none" className="text-[15px] leading-[1.45] text-[#2e3745] mt-2">{remote}</p></div>
      </div>
      <div className="bg-white p-6 sm:p-7 flex items-center gap-5 w-[86%] self-end shadow-[0_30px_60px_-36px_rgba(0,30,90,0.55)]" data-testid="location-coverage-onsite">
        <span className="ai-icon-tile" style={{ background: C.navy, color: "#fff" }}><MapPin size={24} strokeWidth={1.75} /></span>
        <div><p className="font-serif text-[32px] leading-none" style={{ color: C.navy }}>Onsite</p><p data-type-role="none" className="text-[15px] leading-[1.45] text-[#2e3745] mt-2">{onsite}</p></div>
      </div>
    </div>
  </div>
);

// Decorative tile that completes the services grid.
export const BlockTile = ({ className = "" }) => (
  <svg viewBox="0 0 120 90" preserveAspectRatio="none" className={`ai-mini ${className}`} aria-hidden="true" data-testid="location-block-tile">
    <rect x="0" y="0" width="120" height="90" fill={C.pale} /><rect x="0" y="0" width="34" height="90" fill={C.navy} />
    <rect x="34" y="34" width="40" height="56" fill={C.royal} /><rect x="74" y="12" width="28" height="44" fill={C.sky} />
    <rect x="88" y="56" width="32" height="34" fill={C.sage} /><rect x="60" y="20" width="6" height="30" fill={C.gold} />
    <rect x="44" y="0" width="30" height="20" fill={C.ice} />
  </svg>
);
