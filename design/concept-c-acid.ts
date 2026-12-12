import { animateCompactWave, commonCrates, fitMockup, renderCommonTracks, renderCrates, renderPlayerProgress } from './mockup'

fitMockup()
renderPlayerProgress()
renderCrates(commonCrates)
renderCommonTracks()
animateCompactWave(7, (line) => `rgba(0,0,0,${0.10 + line * 0.035})`)
