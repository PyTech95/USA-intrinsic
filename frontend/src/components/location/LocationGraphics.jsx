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
