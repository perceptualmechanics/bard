import { Pipe, PipeTransform } from '@angular/core';
import { renderMarkdown } from './markdown';

/** Pure, so each message is parsed again only when its text changes. */
@Pipe({ name: 'markdown' })
export class MarkdownPipe implements PipeTransform {
  transform(source: string): string {
    return renderMarkdown(source);
  }
}
