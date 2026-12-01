import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPreserved, byJournal } from './edit-preservation-contract.mjs';
test('preservation distinguishes omission and explicit null',()=>{assertPreserved({notes:null},{notes:null},['notes']);assert.throws(()=>assertPreserved({notes:null},{},['notes']),/Presence changed/);assert.throws(()=>assertPreserved({},{notes:null},['notes']),/Presence changed/);});
test('preservation checks selected metadata exactly',()=>{assertPreserved({notes:'keep',amount:'1.25'},{notes:'keep',amount:'1.25',updated_at:'new'},['notes','amount']);assert.throws(()=>assertPreserved({amount:'1.25'},{amount:'1.26'},['amount']),/Value changed/);});
test('journal index handles reordering and rejects ambiguity',()=>{assert.equal(byJournal([{transaction_journal_id:'2'},{transaction_journal_id:'1'}]).get('1').transaction_journal_id,'1');for(const id of ['2',null,'0','x'])assert.throws(()=>byJournal([{transaction_journal_id:'2'},{transaction_journal_id:id}]),/Ambiguous/);});
