/**
 * The player for components without a bundler's plugin. The plugins leave this file out, as each import brings its player there.
 *
 * This one also plays what `optimize()` gives, and shows its first pictures. That is 1.5 KB more than './element.js', which would do for everything else: then
 * an app that uses `optimize()` has to import 'bloddie/optimized' itself.
 */
// @ts-ignore It lies next to this file once both are built.
import './optimized.js'
