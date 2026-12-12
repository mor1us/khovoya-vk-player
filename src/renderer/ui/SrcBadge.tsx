export function SrcBadge({ src }: { src: 'vk' | 'sc' }) {
  return src === 'sc'
    ? <span className="srcb sc" title="SoundCloud">SC</span>
    : <span className="srcb vk" title="ВКонтакте">ВК</span>
}
