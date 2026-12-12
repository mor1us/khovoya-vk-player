const audio = document.querySelector<HTMLAudioElement>('#a')
const time = document.getElementById('t')
const start = document.getElementById('go')

if (audio && time && start) {
  start.addEventListener('click', () => {
    void audio.play()
    setInterval(() => { time.textContent = audio.currentTime.toFixed(1) }, 200)
  })
}
