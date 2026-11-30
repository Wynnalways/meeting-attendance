import { sqliteTable,text,integer,uniqueIndex } from 'drizzle-orm/sqlite-core';
export const meetings=sqliteTable('meetings',{
 id:text('id').primaryKey(),meetingId:text('meeting_id').notNull().default(''),ownerId:text('owner_id').notNull(),token:text('token').notNull().unique(),subject:text('subject').notNull(),date:text('date').notNull(),start:text('start').notNull(),end:text('end').notNull(),location:text('location').notNull(),organizer:text('organizer').notNull(),chair:text('chair').notNull(),meetingType:text('meeting_type').notNull().default('meeting'),trainer:text('trainer').notNull().default(''),contents:text('contents').notNull(),invited:integer('invited').notNull(),remarks:text('remarks').notNull(),closed:integer('closed').notNull().default(0),created:text('created').notNull()
});
export const attendance=sqliteTable('attendance',{
 id:text('id').primaryKey(),meetingId:text('meeting_id').notNull().references(()=>meetings.id,{onDelete:'cascade'}),identity:text('identity').notNull(),firstName:text('first_name').notNull(),lastName:text('last_name').notNull(),name:text('name').notNull(),company:text('company').notNull(),department:text('department').notNull(),source:text('source').notNull(),checkedAt:text('checked_at').notNull()
},t=>[uniqueIndex('attendance_identity').on(t.meetingId,t.identity)]);
export const settings=sqliteTable('settings',{key:text('key').primaryKey(),value:text('value').notNull()});
