import { Composition } from "remotion";
import { Elex20, DURACAO } from "./Elex20";
import { Elex20v2, DURACAO_V2 } from "./v2/Elex20v2";

export const Root = () => (
  <>
    <Composition id="Elex20" component={Elex20} durationInFrames={DURACAO} fps={30} width={1920} height={1080} />
    <Composition id="Elex20v2" component={Elex20v2} durationInFrames={DURACAO_V2} fps={30} width={1920} height={1080} />
  </>
);
