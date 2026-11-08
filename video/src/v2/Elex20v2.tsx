import { AbsoluteFill } from "remotion";
import { TransitionSeries, linearTiming, springTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { iris } from "@remotion/transitions/iris";
import { clockWipe } from "@remotion/transitions/clock-wipe";
import { flip } from "@remotion/transitions/flip";
import { C } from "../ui";
import { Filme } from "./kit";
import { Abertura, Direcao, Faixa, Rua } from "./cenas1";
import { Classificacao, Fim, Firmware, Passos, Resultados, Servidor, Urgencia } from "./cenas2";
import { Dados, Proposta } from "./cenas3";

const W = { width: 1920, height: 1080 };
// [cena, duração em quadros a 30 fps, transição de entrada]
const CENAS = [
  [Abertura, 180, null],
  [Rua, 360, fade()],
  [Faixa, 330, iris(W)],
  [Direcao, 420, wipe({ direction: "from-right" })],
  [Classificacao, 420, slide({ direction: "from-bottom" })],
  [Urgencia, 300, clockWipe(W)],
  [Firmware, 300, flip({ direction: "from-left" })],
  [Servidor, 450, slide({ direction: "from-right" })],
  [Proposta, 360, fade()],
  [Dados, 420, slide({ direction: "from-left" })],
  [Resultados, 480, wipe({ direction: "from-bottom-left" })],
  [Passos, 360, iris(W)],
  [Fim, 240, fade()],
] as const;
const TRANS = 20;

export const DURACAO_V2 = CENAS.reduce((s, [, d]) => s + d, 0) - TRANS * (CENAS.length - 1);

export const Elex20v2 = () => (
  <AbsoluteFill style={{ backgroundColor: C.bg }}>
    <TransitionSeries>
      {CENAS.flatMap(([Cena, dur, tr], i) => [
        ...(tr
          ? [
              <TransitionSeries.Transition
                key={`t${i}`}
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                presentation={tr as any}
                timing={i % 2 ? springTiming({ config: { damping: 200 }, durationInFrames: TRANS }) : linearTiming({ durationInFrames: TRANS })}
              />,
            ]
          : []),
        <TransitionSeries.Sequence key={`s${i}`} durationInFrames={dur}>
          <Cena />
        </TransitionSeries.Sequence>,
      ])}
    </TransitionSeries>
    <Filme />
  </AbsoluteFill>
);
