import assert from 'node:assert/strict';
import Database from "better-sqlite3";
import test from 'node:test';

import type { Comment } from "../src/db.js";

const db: Database.Database = Database("data/app.db", { readonly: true });

await test('guest can read comments', async() => {
    const response = await fetch('http://localhost:3000/comments', {
        method: 'GET'
    });
    assert.strictEqual(response.status, 200);

    const actual = await response.text();
    
    assert.ok(actual.includes('Hello'));
    assert.ok(actual.includes('Hey!'));
    assert.ok(actual.includes('konnnichiwa'));
});

await test("Guest delete", async() => {
    const loginResponse = await fetch(`http://localhost:3000/auth/login`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ username: 'Alice', password: '1234' })
    });
    const cookieStr = loginResponse.headers.get('set-cookie');
    if (!cookieStr) throw new Error('No set-cookie header found');
    const cookie = cookieStr.split(';')[0];
    if (!cookie) throw new Error('No cookie found');
    
    const newBody = "fourth comment " + Date.now();
    const author = "Alice";
    const postResponse = await fetch(`http://localhost:3000/comments`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ author, body: newBody }),
        headers: {
            'Cookie': cookie
        }
    });
    assert.strictEqual(postResponse.status, 302);

    const getResponse = await fetch(`http://localhost:3000/comments`, {
        method: 'GET',
        redirect: 'manual',
        headers: {
            'Cookie': cookie
        }
    });
    const responseText = await getResponse.text();
    const regex = /name="token" value="([^"]+)"/;
    const match = regex.exec(responseText);
    if (!match) throw new Error('No token found in response');
    const token = match[1];
    if (!token) throw new Error('No token found');

    const result = db.prepare(`SELECT * FROM comments WHERE author = ? AND body = ?`).get(author, newBody) as Comment;
    assert.ok(result);
    const newCommentId = result.id;
    
    // guest delete
    const guestResponse = await fetch(`http://localhost:3000/comments/${newCommentId}/delete`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ token: token })
    });
    assert.strictEqual(guestResponse.status, 401);
    const result2 = db.prepare(`SELECT * FROM comments WHERE author = ? AND body = ?`).get(author, newBody) as Comment;
    assert.strictEqual(result2.id, newCommentId);
    assert.strictEqual(result2.body, newBody);
});

await test("Owner delete", async() => {
    const loginResponse = await fetch(`http://localhost:3000/auth/login`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ username: 'Alice', password: '1234' })
    });
    const cookieStr = loginResponse.headers.get('set-cookie');
    if (!cookieStr) throw new Error('No set-cookie header found');
    const cookie = cookieStr.split(';')[0];
    if (!cookie) throw new Error('No cookie found');
    
    const newBody = "fourth comment " + Date.now();
    const author = "Alice";
    const postResponse = await fetch(`http://localhost:3000/comments`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ author, body: newBody }),
        headers: {
            'Cookie': cookie
        }
    });
    assert.strictEqual(postResponse.status, 302);

    const getResponse = await fetch(`http://localhost:3000/comments`, {
        method: 'GET',
        redirect: 'manual',
        headers: {
            'Cookie': cookie
        }
    });
    const responseText = await getResponse.text();
    const regex = /name="token" value="([^"]+)"/;
    const match = regex.exec(responseText);
    if (!match) throw new Error('No token found in response');
    const token = match[1];
    if (!token) throw new Error('No token found');

    const result = db.prepare(`SELECT * FROM comments WHERE author = ? AND body = ?`).get(author, newBody) as Comment;
    assert.ok(result);
    const newCommentId = result.id;
    
    // Owner delete
    const userResponse = await fetch(`http://localhost:3000/comments/${newCommentId}/delete`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ token: token }),
        headers: {
            'Cookie': cookie
        }
    });
    assert.strictEqual(userResponse.status, 302);

    const result2 = db.prepare(`SELECT * FROM comments WHERE author = ? AND body = ?`).get(author, newBody) as Comment;
    assert.strictEqual(result2, undefined);
});

await test("IDOR: Bob tries to delete Alice's comment", async() => {
    const loginResponse = await fetch(`http://localhost:3000/auth/login`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ username: 'Alice', password: '1234' })
    });
    const cookieStr = loginResponse.headers.get('set-cookie');
    if (!cookieStr) throw new Error('No set-cookie header found');
    const cookie = cookieStr.split(';')[0];
    if (!cookie) throw new Error('No cookie found');
    
    const newBody = "fourth comment " + Date.now();
    const author = "Alice";
    const postResponse = await fetch(`http://localhost:3000/comments`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ author, body: newBody }),
        headers: {
            'Cookie': cookie
        }
    });
    assert.strictEqual(postResponse.status, 302);

    const result = db.prepare(`SELECT * FROM comments WHERE author = ? AND body = ?`).get(author, newBody) as Comment;
    assert.ok(result);
    const newCommentId = result.id;
    
    const loginResponseBob = await fetch(`http://localhost:3000/auth/login`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ username: 'Bob', password: '5678' })
    });
    const cookieStrBob = loginResponseBob.headers.get('set-cookie');
    if (!cookieStrBob) throw new Error('No set-cookie header found');
    const cookieBob = cookieStrBob.split(';')[0];
    if (!cookieBob) throw new Error('No cookie found');

    const getResponseBob = await fetch(`http://localhost:3000/comments`, {
        method: 'GET',
        redirect: 'manual',
        headers: {
            'Cookie': cookieBob
        }
    });
    const responseTextBob = await getResponseBob.text();
    const regexBob = /name="token" value="([^"]+)"/;
    const matchBob = regexBob.exec(responseTextBob);
    if (!matchBob) throw new Error('No token found in response');
    const tokenBob = matchBob[1];
    if (!tokenBob) throw new Error('No token found');

    // Owner delete
    const userResponse = await fetch(`http://localhost:3000/comments/${newCommentId}/delete`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ token: tokenBob }),
        headers: {
            'Cookie': cookieBob
        }
    });
    assert.strictEqual(userResponse.status, 403);

    const result2 = db.prepare(`SELECT * FROM comments WHERE author = ? AND body = ?`).get(author, newBody) as Comment;
    assert.ok(result2);
});
