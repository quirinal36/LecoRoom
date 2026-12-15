import { createRoot } from 'react-dom/client'
import { publicTour, initial } from '../mapper/project'
import Tour from './Tour'

createRoot(document.getElementById('root')!).render(
  <Tour
    data={publicTour(initial)}
    reserve={() => {
      location.href = 'https://room.letscoding.kr/#reserve'
    }}
  />,
)
