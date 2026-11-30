import { sqliteTable,text,integer,uniqueIndex } from 'drizzle-orm/sqlite-core';
export const meetings=sqliteTable('meetings',{
 id:text('id').primaryKey(),meetingId:text('meeting_id').notNull().default(''),ownerId:text('owner_id').notNull(),token:text('token').notNull().unique(),subject:text('subject').notNull(),date:text('date').notNull(),start:text('start').notNull(),end:text('end').notNull(),location:text('location').notNull(),organizer:text('organizer').notNull(),chair:text('chair').notNull(),meetingType:text('meeting_type').notNull().default('meeting'),trainer:text('trainer').notNull().default(''),contents:text('contents').notNull(),invited:integer('invited').notNull(),remarks:text('remarks').notNull(),closed:integer('closed').notNull().default(0),created:text('created').notNull()
});
export const attendance=sqliteTable('attendance',{
 id:text('id').primaryKey(),meetingId:text('meeting_id').notNull().references(()=>meetings.id,{onDelete:'cascade'}),identity:text('identity').notNull(),firstName:text('first_name').notNull(),lastName:text('last_name').notNull(),name:text('name').notNull(),company:text('company').notNull(),department:text('department').notNull(),source:text('source').notNull(),checkedAt:text('checked_at').notNull()
},t=>[uniqueIndex('attendance_identity').on(t.meetingId,t.identity)]);
export const settings=sqliteTable('settings',{key:text('key').primaryKey(),value:text('value').notNull()});
export const organizerAccounts=sqliteTable('organizer_accounts',{
 id:text('id').primaryKey(),username:text('username').notNull().unique(),fullName:text('full_name').notNull(),company:text('company').notNull(),department:text('department').notNull(),reason:text('reason').notNull(),passwordHash:text('password_hash').notNull(),passwordSalt:text('password_salt').notNull(),status:text('status').notNull().default('pending'),role:text('role').notNull().default('organizer'),created:integer('created').notNull(),updated:integer('updated').notNull()
});
export const organizerSessions=sqliteTable('organizer_sessions',{
 tokenHash:text('token_hash').primaryKey(),userId:text('user_id').notNull().references(()=>organizerAccounts.id),expires:integer('expires').notNull(),created:integer('created').notNull()
});
export const authLimits=sqliteTable('auth_limits',{key:text('key').primaryKey(),count:integer('count').notNull(),expires:integer('expires').notNull()});
