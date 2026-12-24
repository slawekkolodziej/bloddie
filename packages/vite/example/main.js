import { markup } from '@bloddie/vite/markup'
import check from './check.json?bloddie&loop'

document.querySelector('#imported').innerHTML = markup(check, { autoplay: true, loop: true })
