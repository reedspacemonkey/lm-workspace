import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { TiptapCodeBlock } from './TiptapCodeBlock';
import { common, createLowlight } from 'lowlight';
import "highlight.js/styles/github-dark.css";

const lowlight = createLowlight(common);

export const ArtifactCodeBlock = CodeBlockLowlight.extend({
  draggable: true,
  addNodeView() {
    return ReactNodeViewRenderer(TiptapCodeBlock);
  },
}).configure({ lowlight });
