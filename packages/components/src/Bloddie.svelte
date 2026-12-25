<script>
  import { onMount, untrack } from 'svelte'
  import { inside, mounted, sort } from './component.js'
  import './engine.js'

  let { element = $bindable(), ...props } = $props()
  const it = $derived(sort(props))
  const handlers = $derived(Object.fromEntries(Object.entries(it.handlers).map(([name, handler]) => [name, (event) => handler(event.detail)])))
  onMount(() => mounted(element, props.onready))
</script>

{#key it.key}
  <!-- Written once: the player hides the picture in there. -->
  <bloddie-player bind:this={element} {...it.rest} {...it.attributes} {...handlers}>{@html untrack(() => inside(props.src, it.attributes))}</bloddie-player>
{/key}
