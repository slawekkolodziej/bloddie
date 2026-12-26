import { Player } from 'bloddie/riv'
const data = await (await fetch('./files/door.riv')).arrayBuffer()
document.querySelector('#bytes').src = data
window.player = new Player(document.querySelector('canvas'), { src: './files/slide.riv', autoplay: true })
window.other = new Player(document.createElement('canvas'), { src: './files/gate.riv', offscreen: 'render' })
document.body.append(window.other.canvas)