import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import TaskList from '@tiptap/extension-task-list';
import Image from '@tiptap/extension-image';
import Dropcursor from '@tiptap/extension-dropcursor';
import Youtube from '@tiptap/extension-youtube';
import { TextStyle } from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableCell } from '@tiptap/extension-table-cell';
import { useEffect, useRef, useState } from 'react';
import { Markdown } from 'tiptap-markdown';
import { ArtifactCodeBlock } from './ArtifactCodeBlock';
import { Bold, Italic, Strikethrough, Code, List, ListOrdered, Quote, Heading2, Heading3, Highlighter, CheckSquare, Image as ImageIcon, Youtube as YoutubeIcon, Table as TableIcon, PaintBucket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ToggleableTaskItem } from './ToggleableTaskItem';
import { isSafeHttpUrl } from '@/lib/serverSecurity';
import { toast } from 'sonner';

interface MarkdownBlockEditorProps {
  content: string;
  isEditing: boolean;
  onChange?: (content: string) => void;
  className?: string;
}

const MenuBar = ({ editor }: { editor: any }) => {
  const [imageUrl, setImageUrl] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [imageOpen, setImageOpen] = useState(false);
  const [youtubeOpen, setYoutubeOpen] = useState(false);

  if (!editor) {
    return null;
  }

  const handleInsertImage = () => {
    const trimmed = imageUrl.trim();
    if (!trimmed) return;
    if (!isSafeHttpUrl(trimmed)) {
      toast.error('Image URL must use http:// or https://');
      return;
    }
    editor.chain().focus().setImage({ src: trimmed }).run();
    setImageUrl('');
    setImageOpen(false);
  };

  const handleInsertYoutube = () => {
    const trimmed = youtubeUrl.trim();
    if (!trimmed) return;
    if (!isSafeHttpUrl(trimmed)) {
      toast.error('Video URL must use http:// or https://');
      return;
    }
    editor.commands.setYoutubeVideo({
      src: trimmed,
      width: 640,
      height: 480,
    });
    setYoutubeUrl('');
    setYoutubeOpen(false);
  };

  const addTable = () => {
    editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  };

  return (
    <div className="flex flex-wrap items-center gap-1 p-2 bg-muted/30 border-b rounded-t-xl z-10 sticky top-0 backdrop-blur-sm">
      <Button
        type="button" variant="ghost" size="icon" aria-label="Bold" className={`h-8 w-8 ${editor.isActive('bold') ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className="w-4 h-4" />
      </Button>
      <Button
        type="button" variant="ghost" size="icon" aria-label="Italic" className={`h-8 w-8 ${editor.isActive('italic') ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className="w-4 h-4" />
      </Button>
      <Button
        type="button" variant="ghost" size="icon" aria-label="Strikethrough" className={`h-8 w-8 ${editor.isActive('strike') ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough className="w-4 h-4" />
      </Button>
      <div className="h-4 w-[1px] bg-border mx-1" />
      <input
        type="color"
        aria-label="Text color"
        onInput={event => editor.chain().focus().setColor((event.target as HTMLInputElement).value).run()}
        value={editor.getAttributes('textStyle').color || '#000000'}
        data-testid="setColor"
        className="w-6 h-6 p-0 border-0 cursor-pointer bg-transparent rounded overflow-hidden"
        title="Text Color"
      />
      <Button
        type="button" variant="ghost" size="icon" aria-label="Highlight" className={`h-8 w-8 ${editor.isActive('highlight') ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleHighlight().run()}
      >
        <Highlighter className="w-4 h-4" />
      </Button>
      <div className="h-4 w-[1px] bg-border mx-1" />
      <Button
        type="button" variant="ghost" size="icon" aria-label="Heading 2" className={`h-8 w-8 ${editor.isActive('heading', { level: 2 }) ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 className="w-4 h-4" />
      </Button>
      <Button
        type="button" variant="ghost" size="icon" aria-label="Heading 3" className={`h-8 w-8 ${editor.isActive('heading', { level: 3 }) ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
      >
        <Heading3 className="w-4 h-4" />
      </Button>
      <div className="h-4 w-[1px] bg-border mx-1" />
      <Button
        type="button" variant="ghost" size="icon" aria-label="Bullet list" className={`h-8 w-8 ${editor.isActive('bulletList') ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List className="w-4 h-4" />
      </Button>
      <Button
        type="button" variant="ghost" size="icon" aria-label="Ordered list" className={`h-8 w-8 ${editor.isActive('orderedList') ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered className="w-4 h-4" />
      </Button>
      <Button
        type="button" variant="ghost" size="icon" aria-label="Task list" className={`h-8 w-8 ${editor.isActive('taskList') ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleTaskList().run()}
      >
        <CheckSquare className="w-4 h-4" />
      </Button>
      <Button
        type="button" variant="ghost" size="icon" aria-label="Blockquote" className={`h-8 w-8 ${editor.isActive('blockquote') ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quote className="w-4 h-4" />
      </Button>
      <Button
        type="button" variant="ghost" size="icon" aria-label="Code block" className={`h-8 w-8 ${editor.isActive('codeBlock') ? 'bg-muted shadow-sm' : ''}`}
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
      >
        <Code className="w-4 h-4" />
      </Button>
      <div className="h-4 w-[1px] bg-border mx-1" />
      <Popover open={imageOpen} onOpenChange={setImageOpen}>
        <PopoverTrigger
          type="button"
          className="inline-flex items-center justify-center h-8 w-8 rounded-md text-sm font-medium hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
          title="Add Image URL"
          aria-label="Add image URL"
        >
          <ImageIcon className="w-4 h-4" />
        </PopoverTrigger>
        <PopoverContent className="w-72 p-3 space-y-2.5" align="start">
          <div className="text-xs font-semibold text-foreground">Insert Image URL</div>
          <input
            type="url"
            placeholder="https://example.com/image.png"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleInsertImage();
              }
            }}
            className="w-full text-xs px-2.5 py-1.5 rounded-md border border-input bg-background focus:outline-none focus-visible:border-primary/50 transition-colors"
            autoFocus
          />
          <div className="flex justify-end gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs px-2"
              onClick={() => setImageOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 text-xs px-2.5"
              onClick={handleInsertImage}
              disabled={!imageUrl.trim()}
            >
              Insert
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <Popover open={youtubeOpen} onOpenChange={setYoutubeOpen}>
        <PopoverTrigger
          type="button"
          className="inline-flex items-center justify-center h-8 w-8 rounded-md text-sm font-medium hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
          title="Add YouTube Video"
          aria-label="Add YouTube video"
        >
          <YoutubeIcon className="w-4 h-4" />
        </PopoverTrigger>
        <PopoverContent className="w-72 p-3 space-y-2.5" align="start">
          <div className="text-xs font-semibold text-foreground">Insert YouTube Video URL</div>
          <input
            type="url"
            placeholder="https://youtube.com/watch?v=..."
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleInsertYoutube();
              }
            }}
            className="w-full text-xs px-2.5 py-1.5 rounded-md border border-input bg-background focus:outline-none focus-visible:border-primary/50 transition-colors"
            autoFocus
          />
          <div className="flex justify-end gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs px-2"
              onClick={() => setYoutubeOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 text-xs px-2.5"
              onClick={handleInsertYoutube}
              disabled={!youtubeUrl.trim()}
            >
              Insert
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <Button
        type="button" variant="ghost" size="icon" aria-label="Insert table" className="h-8 w-8"
        onClick={addTable}
        title="Add Table"
      >
        <TableIcon className="w-4 h-4" />
      </Button>
    </div>
  );
};

export const MarkdownBlockEditor = ({ content, isEditing, onChange, className }: MarkdownBlockEditorProps) => {
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        dropcursor: false,
      }),
      ArtifactCodeBlock,
      Markdown,
      Highlight.configure({
        multicolor: true,
      }),
      TaskList,
      ToggleableTaskItem.configure({
        nested: true,
      }),
      Image,
      Dropcursor.configure({
        color: 'var(--primary)',
        width: 2,
      }),
      Youtube.configure({
        controls: false,
      }),
      TextStyle,
      Color,
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({
        placeholder: 'Write something...',
      }),
    ],
    content,
    editable: isEditing,
    onUpdate: ({ editor }) => {
      if (onChangeRef.current) {
        onChangeRef.current((editor.storage as any).markdown.getMarkdown());
      }
    },
    editorProps: {
      attributes: {
        class: `prose prose-sm dark:prose-invert max-w-none focus:outline-none min-h-[1em] prose-ul:list-disc prose-ol:list-decimal [&_ul[data-type="taskList"]]:list-none [&_ul[data-type="taskList"]]:pl-0 [&_ul[data-type="taskList"]_li]:flex [&_ul[data-type="taskList"]_li]:items-start [&_ul[data-type="taskList"]_li>label]:mr-2 [&_ul[data-type="taskList"]_li>label>input]:mt-1 prose-table:border-collapse prose-th:bg-muted/50 prose-th:border prose-th:p-2 prose-td:border prose-td:p-2 ${className || ''}`,
      },
    },
  }, [isEditing]);

  // Handle streaming updates while NOT editing with 60 FPS animation frame alignment
  useEffect(() => {
    if (!editor || isEditing) return;

    let rafId: number | null = null;
    rafId = requestAnimationFrame(() => {
      const currentMarkdown = (editor.storage as any).markdown?.getMarkdown();
      if (currentMarkdown !== content) {
        editor.commands.setContent(content, { emitUpdate: false }) as any;
      }
    });

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [content, editor, isEditing]);

  return (
    <div className={`flex flex-col h-full ${isEditing ? 'bg-background border rounded-lg overflow-hidden shadow-sm' : ''}`}>
      {isEditing && <MenuBar editor={editor} />}
      <div className={`flex-1 overflow-y-auto cursor-text ${isEditing ? 'p-4' : ''}`} onClick={() => editor?.commands.focus('end')}>
        <EditorContent editor={editor} className="min-h-full [&>div]:min-h-full" />
      </div>
    </div>
  );
}
