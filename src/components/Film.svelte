<script lang="ts">
  // The one-minute film, in a window of its own. The video loads only when it is opened.
  let dialog: HTMLDialogElement
  let open = $state(false)
  const at = (name: string) => `${import.meta.env.BASE_URL}film/${name}`
  function hide() { open = false; dialog.close() }
  export function show() { open = true; dialog.showModal() }
</script>

<!-- A click beside the picture closes it, like Escape. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-label="The film" data-lenis-prevent onclose={() => (open = false)} onclick={(e) => { if (e.target === dialog) hide() }}>
  {#if open}
    <video src={at('inspiratio.mp4')} poster={at('poster.jpg')} controls autoplay playsinline>
      <track kind="captions" srclang="en" label="English" src={at('inspiratio.vtt')} />
    </video>
    <button onclick={hide}>Close</button>
  {/if}
</dialog>

<style>
  dialog { border: 0; padding: 0; background: none; width: min(1280px, 94vw, 150vh); margin: auto; overflow: visible; }
  dialog::backdrop { background: rgb(4 6 12 / 0.92); }
  video { display: block; width: 100%; aspect-ratio: 16 / 9; background: #000; }
  button { display: block; margin: 14px 0 0 auto; border: 0; background: none; color: #fff; font-size: 14px; cursor: pointer; padding: 8px 0; }
  button:hover { text-decoration: underline; text-underline-offset: 4px; }
</style>
