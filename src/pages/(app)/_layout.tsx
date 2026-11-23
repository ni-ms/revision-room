import { MantineProvider, createTheme } from '@mantine/core'
import { DeepSpaceAuthProvider } from 'deepspace'
import { Outlet } from 'react-router-dom'
import '@mantine/core/styles.css'

const theme = createTheme({
  primaryColor: 'iris',
  colors: { iris: ['#f1edff', '#e8e0ff', '#d2c5fe', '#b7a3fb', '#a087f5', '#876bed', '#6c50dc', '#583cbd', '#482fa1', '#39247f'] },
  primaryShade: 7,
  defaultRadius: 'md',
  fontFamily: 'Inter, "Avenir Next", system-ui, sans-serif',
  headings: { fontFamily: 'Inter, "Avenir Next", system-ui, sans-serif' },
})

export default function AppLayout() {
  return <DeepSpaceAuthProvider><MantineProvider theme={theme} forceColorScheme="light"><Outlet /></MantineProvider></DeepSpaceAuthProvider>
}
