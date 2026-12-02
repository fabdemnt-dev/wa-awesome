import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackKey,clean,toggleFeedback,summary,saveFeedback,loadFeedback} from './feedback.js';
test('feedback may include multiple labels for a single puzzle and can be undone independently',()=>{
 let feedback=toggleFeedback({},'n04','hard');
 feedback=toggleFeedback(feedback,'n04','similar');
 feedback=toggleFeedback(feedback,'n02','repeat');
 assert.deepEqual(feedback,{n02:['repeat'],n04:['hard','similar']});
 assert.equal(summary(feedback),'おやすみ配達便｜おまかせ配達の感想\nNo.2：同じ問題が出た\nNo.4：むずかしかった、前の問題に似てた');
 feedback=toggleFeedback(feedback,'n04','hard');
 assert.deepEqual(feedback.n04,['similar']);assert.equal(summary({}),'');
});
test('only known puzzles and labels are included and duplicates are removed',()=>{
 assert.deepEqual(clean({n01:['fake','fun','fun'],n02:null,n03:['hard'],tutorial:['hard']}),{n01:['fun'],n03:['hard']});
 assert.deepEqual(toggleFeedback({},'n1','repeat'),{});
 assert.deepEqual(toggleFeedback({},'n01','__proto__'),{});
});
test('feedback is stored locally apart from draw history, and inaccessible storage fails gracefully',()=>{
 const m=new Map(), storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
 assert.equal(loadFeedback(storage),null);
 assert.equal(saveFeedback(storage,{n01:['fun']}),true);
 assert.deepEqual(loadFeedback(storage),{n01:['fun']});
 assert.deepEqual([...m.keys()],[feedbackKey]);
 m.set(feedbackKey,'corrupted');assert.equal(loadFeedback(storage),null);
 assert.equal(saveFeedback({setItem(){throw Error('Blocked');}},{n01:['fun']}),false);
});
