import { Presentation, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Seo } from '../components/Seo'
import { seo } from '../seo'
import '../styles/workspace.css'

export default function Landing() {
  return <div className="rr-landing" data-testid="static-landing">
    <Seo {...seo} path="/" />
    <header className="rr-header">
      <Link to="/" className="rr-brand"><span className="rr-brand-icon"><Presentation size={19} /></span>Revision Room</Link>
      <Link to="/home" className="rr-landing-signin">Sign in <ArrowRight size={16} /></Link>
    </header>
    <main className="rr-landing-content">
      <h1>Design your next slide deck together.</h1>
      <p>Work together on slides and notes, submit a version, and use instructor feedback to improve your next draft.</p>
      <Link to="/home" className="rr-primary-link">Open Revision Room <ArrowRight size={17} /></Link>
    </main>
  </div>
}
