<script>
  import { onMount, untrack } from 'svelte'
  import { hear, inside, mounted, sort, typeOf } from './component.js'
  import './engine.js'

  let { element = $bindable(), ...props } = $props()
  const it = $derived(sort(props))
  const handlers = $derived(Object.fromEntries(Object.entries(it.handlers).map(([name, handler]) => [`on${typeOf(name)}`, hear(handler)])))
  onMount(() => mounted(element, it.handlers))
</script>

{#key it.key}
  <!-- Written once: the player hides the picture in there. -->
  <bloddie-player bind:this={element} {...it.rest} {...it.attributes} {...handlers}>{@html untrack(() => inside(props.src, it.attributes))}</bloddie-player>
{/key}
