import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'

export function patchLegacyRoutes(cwd) {
  function patch(file,from,to) {
    const path=resolve(cwd,file)
    const text=readFileSync(path,'utf8')
    if (!text.includes(from)) throw Error('Check legacy routing in '+file)
    writeFileSync(path,text.replaceAll(from,to))
  }
  patch('src/app/router.tsx','{ index: true, element: <HomePage /> },',
    "{ index: true, element: <HomePage /> },\n        { path: 'fracture-files', element: <HomePage /> },")
  for (const file of ['src/components/HeaderBar.tsx','src/app/WorkbenchShell.tsx']) {
    patch(file,"pathname === '/'","(pathname === '/' || pathname === '/fracture-files/' || pathname === '/fracture-files')")
  }
  for (const file of ['src/components/HeaderBar.tsx','src/app/ErrorBoundary.tsx','src/pages/NotFoundPage.tsx']) {
    patch(file,'to="/"','to="/fracture-files/"')
  }
  patch('src/app/ErrorBoundary.tsx','href="./"','href="/fracture-files/"')
  patch('index.html','./favicon.svg','/favicon.svg')
}
