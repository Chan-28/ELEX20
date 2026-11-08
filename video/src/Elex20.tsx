import { AbsoluteFill } from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { C } from "./ui";
import {
  Abertura,
  Problema,
  Direcao,
  Classificacao,
  Urgencia,
  Firmware,
  Pipeline,
  Encerramento,
} from "./scenes";

// Duração de cada cena em quadros (30 fps); as transições sobrepõem TRANS quadros.
const CENAS = [
  [Abertura, 150],
  [Problema, 240],
  [Direcao, 420],
  [Classificacao, 330],
  [Urgencia, 300],
  [Firmware, 300],
  [Pipeline, 420],
  [Encerramento, 180],
] as const;
const TRANS = 18;

export const DURACAO =
  CENAS.reduce((s, [, d]) => s + d, 0) - TRANS * (CENAS.length - 1);

export const Elex20 = () => (
  <AbsoluteFill style={{ backgroundColor: C.bg }}>
    <TransitionSeries>
      {CENAS.flatMap(([Cena, dur], i) => [
        ...(i > 0
          ? [
              <TransitionSeries.Transition
                key={`t${i}`}
                presentation={i % 2 ? fade() : slide({ direction: "from-right" })}
                timing={linearTiming({ durationInFrames: TRANS })}
              />,
            ]
          : []),
        <TransitionSeries.Sequence key={`s${i}`} durationInFrames={dur}>
          <Cena />
        </TransitionSeries.Sequence>,
      ])}
    </TransitionSeries>
  </AbsoluteFill>
);
