// The 301 tour alone, for other Let's Coding sites to show in a frame (/tour-embed?from=winter).
// public/_headers lists the sites allowed to frame it.
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { initial, publicTour, tourSchema, type TourData } from '../mapper/project'
import Loader from '../Loader'
import Tour from './Tour'
import '../style.css'

// rental: whether the tour may speak of renting the room.
type Partner = { brand: string; label: string; href: string; rental: boolean }
const partners: Record<string, Partner> = {
  winter: {
    brand: '렛츠코딩앤플레이',
    label: '겨울특강 수강신청',
    href: 'https://winter.letscoding.kr/#register',
    rental: false,
  },
}
const room: Partner = {
  brand: '렛츠코딩 공간대여',
  label: '공간대여 예약하기',
  href: 'https://room.letscoding.kr/#reserve',
  rental: true,
}
const partner = partners[new URLSearchParams(location.search).get('from') ?? ''] ?? room

function Embed() {
  const [data, setData] = useState<{ tour: TourData; estimated: boolean }>()
  useEffect(() => {
    fetch('/api/tour')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => tourSchema.parse(json))
      .then((tour) => setData({ tour, estimated: false }))
      .catch(() => setData({ tour: publicTour(initial), estimated: true }))
  }, [])
  if (!data) return <Loader step={2} />
  return (
    <Tour
      data={data.tour}
      estimated={data.estimated}
      brand={partner.brand}
      rental={partner.rental}
      // A framed page may move the page around it only from a click.
      action={{ label: partner.label, run: () => window.open(partner.href, '_top') }}
    />
  )
}

createRoot(document.getElementById('root')!).render(<Embed />)
