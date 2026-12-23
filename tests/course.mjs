import {selfCheck} from '../site/check.js';
import {sampleFile} from '../site/course.js';
import fs from 'node:fs';
for(let i=1;i<=18;i++){
const f=sampleFile(i);console.log(f,selfCheck(fs.readFileSync('site/samples/'+f,'utf8'),i))
}
