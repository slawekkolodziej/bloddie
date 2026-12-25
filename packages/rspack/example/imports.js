import 'bloddie/element'
import { markup } from '@bloddie/rspack/markup'
import hero from './hero.json?bloddie'
import orbit from './orbit.json?bloddie&render=css'
document.querySelector('#here').innerHTML = markup(hero, { autoplay: true, loop: true }) + markup(orbit, { autoplay: true, loop: true })
