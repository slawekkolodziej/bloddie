/** From lottie-android's test assets; scripts/fetch-corpus.sh downloads them. */
export const folder = '/corpus/android/lottiefiles/'

export const files = `
Plane, a_mountain, animated_graph, animated_laptop_, atm_link, bell, birds, bomb, books, brain__,
browser, building_evolution_animation, camera, check_pop, clock, cloud_disconnection, coding_ape,
coinfall, construction_site, cooking_app, credit_card, curly_hair_character_loop,
day_night_cycle, delivery_van, dog, elephant_trunk_swing, emoji_shock, emoji_tongue,
emoji_wink, empty_status, finance_animation, fish, frog, funky_chicken, gears, glow_loading,
infinite_rainbow, jojo_the_bird, jolly_walker, location_pin, mailsent, map_animation, medal, mindful,
money, motorcycle, octopus, penguin, play_and_like_it, rocket, scan, soda_loader, splashy_loader,
star 2, summer, tractor, trophy, vr_animation, walking, washing_machine, yoga_carpet
`
  .split(',')
  .map((name) => name.trim().replace(/\s*\n\s*/g, ' '))
