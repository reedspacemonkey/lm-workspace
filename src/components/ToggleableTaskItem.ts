import TaskItem from '@tiptap/extension-task-item';
import { getRenderedAttributes } from '@tiptap/core';

export const ToggleableTaskItem = TaskItem.extend({
  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      const listItem = document.createElement("li");
      const checkboxWrapper = document.createElement("label");
      const checkboxStyler = document.createElement("span");
      const checkbox = document.createElement("input");
      const content = document.createElement("div");
      
      const updateA11Y = (currentNode: any) => {
        checkbox.ariaLabel = `Task item checkbox for ${currentNode.textContent || "empty task item"}`;
      };
      updateA11Y(node);
      
      checkboxWrapper.contentEditable = "false";
      checkbox.type = "checkbox";
      checkbox.addEventListener("mousedown", (event) => event.preventDefault());
      
      checkbox.addEventListener("change", (event) => {
        const { checked } = event.target as HTMLInputElement;
        
        if (typeof getPos === "function") {
          // We bypass the focus() and command() chain because isEditable might be false,
          // and some commands check for isEditable. We'll directly dispatch a transaction.
          const position = getPos();
          if (typeof position === "number") {
            const tr = editor.state.tr;
            const currentNode = tr.doc.nodeAt(position);
            tr.setNodeMarkup(position, undefined, {
              ...(currentNode?.attrs || {}),
              checked,
            });
            editor.view.dispatch(tr);
            
            // If the editor is read-only, pushing this transaction WILL update the state
            // and emit an update event.
            // Wait, does Tiptap emit 'update' event if we dispatch directly?
            // Usually yes! But just in case, we can emit it manually.
          }
        }
      });
      
      Object.entries(this.options.HTMLAttributes || {}).forEach(([key, value]) => {
        if (value) listItem.setAttribute(key, value as string);
      });
      
      listItem.dataset.checked = String(node.attrs.checked);
      checkbox.checked = node.attrs.checked;
      checkboxWrapper.append(checkbox, checkboxStyler);
      listItem.append(checkboxWrapper, content);
      
      Object.entries(HTMLAttributes).forEach(([key, value]) => {
        if (value) listItem.setAttribute(key, value as string);
      });
      
      let prevRenderedAttributeKeys = new Set(Object.keys(HTMLAttributes));
      
      return {
        dom: listItem,
        contentDOM: content,
        update: (updatedNode) => {
          if (updatedNode.type !== this.type) {
            return false;
          }
          listItem.dataset.checked = String(updatedNode.attrs.checked);
          checkbox.checked = updatedNode.attrs.checked;
          updateA11Y(updatedNode);
          
          return true;
        },
      };
    };
  }
});
