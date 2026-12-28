import React from 'react';
import { Composition } from 'remotion';
import { MASTER_TOTAL_FRAMES, MainVideo } from './MainVideo';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="SolveranBanglaExplainer"
      component={MainVideo}
      durationInFrames={MASTER_TOTAL_FRAMES}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
