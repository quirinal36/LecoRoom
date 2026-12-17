// Look development: the whole tour with the arrangement its light is baked for, built by
// scripts/lookdev.mjs into a page to walk through. Not part of the booking bundle.
import { createRoot } from 'react-dom/client'
import { tourSchema } from '../mapper/project'
import Tour from './Tour'

declare const __TOUR__: unknown
createRoot(document.getElementById('root')!).render(<Tour data={tourSchema.parse(__TOUR__)} />)
