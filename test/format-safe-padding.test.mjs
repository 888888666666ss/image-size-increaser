import assert from 'node:assert/strict';
import { padImageBytes, choosePaddingTarget, PaddingConstraintError } from '../lib/format-safe-image-padding.ts';
const fixtures = {"image/png": "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAFElEQVR4nGMUn+jLAANMDEgAhQMAI88A+wFHo8MAAAAASUVORK5CYII=", "image/jpeg": "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDEooorjPjj/9k=", "image/webp": "UklGRjYAAABXRUJQVlA4ICoAAACQAQCdASoEAAMAAUAmJaACdLoAA5gA/u3O3w2qsrb/6nH/xpH/GkfQoAA="};
for (const [mime,encoded] of Object.entries(fixtures)) {
 const source = Uint8Array.from(Buffer.from(encoded,'base64'));
 for (const exact of [50000,100000,200000]) {
   const out = padImageBytes(source,mime,exact);
   assert.equal(out.length,exact);
   if(mime==='image/jpeg'){assert.equal(out[0],255);assert.equal(out[1],216);assert.equal(out.at(-2),255);assert.equal(out.at(-1),217);}
   if(mime==='image/png'){assert.deepEqual(out.slice(-12),source.slice(-12));assert.ok(Buffer.from(out).includes(Buffer.from('paDd')));}
   if(mime==='image/webp'){assert.equal(new DataView(out.buffer).getUint32(4,true)+8,exact);assert.equal(Buffer.from(out.slice(source.length,source.length+4)).toString(),'JUNK');}
 }
 assert.deepEqual(padImageBytes(source,mime,source.length),source);
 assert.throws(()=>padImageBytes(source,mime,source.length-1),PaddingConstraintError);
 assert.throws(()=>padImageBytes(source,mime,source.length+1),PaddingConstraintError);
}
assert.throws(()=>choosePaddingTarget(100,'image/webp',50001,50001),PaddingConstraintError);
assert.equal(choosePaddingTarget(100,'image/webp',50001,50002),50002);
assert.throws(()=>choosePaddingTarget(100,'image/png',200,100),PaddingConstraintError);
assert.throws(()=>choosePaddingTarget(100,'image/png',101,101),PaddingConstraintError);
console.log('PASS: 9 target/format combinations, unchanged exact source, too small/oversized targets, and WebP parity/range.');
