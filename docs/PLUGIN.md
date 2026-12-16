# Sky Canvas

Generate images, videos, and voiceovers with AI in DeepSeek Harness. Describe an idea in chat or select a reference image on the infinite canvas to compare new versions with the original.

## Set up generation

1. Open Sky Canvas in the DSH sidebar. Go to **Settings → AIGC Providers → Add connection**. Choose a protocol, enter the base URL and API key, select the models you want to use, and save.
2. If your provider uses a different model ID, turn on **Enable mapping** for that connection. Choose a built-in model on the left and enter the full provider ID on the right. For example, map GPT Image 2.6 Flare to `openai/gpt-image-2.6-flare`.
3. To send requests in chat, also configure a chat model on the DSH Models page. The chat model interprets instructions and polishes prompts. The AIGC provider generates the media.

## Start in chat or on the canvas

- **Generate in chat.** Try “Create a photo of a golden retriever running through snow.” The result appears in chat and is saved in Assets, even when the canvas is closed.
- **Work from a reference.** Right-click an image, choose **Generate**, pick a model, and describe the result. For example, use an image-to-video model to make the dog run toward the camera. The result appears on the canvas with a link to its reference. You can also right-click an empty area to start from text. For a voiceover, enter a voice ID.
- **Track progress.** Open **Settings → History** to check job status. Your chosen provider receives the prompt and any reference images and may charge for the request. Stopping local tracking may leave the job running and billable.

## Organize and export

Drop images, video, audio, PDFs, Markdown, or 3D models onto the canvas. Add notes and connections, select nodes as context for the next message, or reuse a workflow from Playbooks. Switching conversations keeps the canvas in place.

Find originals and their usage in Assets. Export a PNG or bundle the canvas and its originals in a ZIP archive. DSH stores canvas data and originals in the host data directory. Curated playbooks can refresh online.
