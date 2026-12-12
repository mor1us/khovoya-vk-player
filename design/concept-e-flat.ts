import { animateCompactWave, commonCrates, fitMockup, renderCommonTracks, renderCrates, renderPlayerProgress } from './mockup'

fitMockup()
renderPlayerProgress()
renderCrates(commonCrates)
renderCommonTracks()
animateCompactWave(4, () => '#0b0b0b')
