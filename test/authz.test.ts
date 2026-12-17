import assert from 'node:assert/strict';
import Database from "better-sqlite3";
import test from 'node:test';
import crypto from 'node:crypto';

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
    const cookie = await login('Alice', '1234');
    
    const newBody = createNewBody();
    const author = "Alice";
    const token = await getToken(cookie);
    const newCommentId = await postAndGetCommentId(author, newBody, cookie);
    
    // guest delete
    const guestResponse = await deleteComment(newCommentId, token);
    assert.strictEqual(guestResponse.status, 401);
    const result2 = getComment(newBody, author);
    assert.ok(result2);
    assert.strictEqual(result2.id, newCommentId);
    assert.strictEqual(result2.body, newBody);
});

await test("Owner delete", async() => {
    const cookie = await login('Alice', '1234');
    
    const newBody = createNewBody();
    const author = "Alice";
    const token = await getToken(cookie);
    const newCommentId = await postAndGetCommentId(author, newBody, cookie);
    
    // Owner delete
    const userResponse = await deleteComment(newCommentId, token, cookie);
    assert.strictEqual(userResponse.status, 302);

    const result2 = getComment(newBody, author);
    assert.strictEqual(result2, undefined);
});

await test("IDOR: Bob tries to delete Alice's comment", async() => {
    const cookie = await login('Alice', '1234');
    const newBody = createNewBody();
    const author = "Alice";
    const newCommentId = await postAndGetCommentId(author, newBody, cookie);
    
    const cookieBob = await login('Bob', '5678');

    const tokenBob = await getToken(cookieBob);

    const userResponse = await deleteComment(newCommentId, tokenBob, cookieBob);
    assert.strictEqual(userResponse.status, 403);

    const result2 = getComment(newBody, author);
    assert.ok(result2);
});

await test("guest cannot post comments", async() => {
    const author = "Alice";
    const token = await getToken();

    const newBody = createNewBody();
    const postResponse = await postComment(author, newBody, undefined, token);
    assert.strictEqual(postResponse.status, 401);

    const result2 = getComment(newBody, author);
    assert.strictEqual(result2, undefined);
});

await test("A comment is saved as session user", async() => {
    const author = "Bob";
    const cookie = await login(author, '5678');
    const token = await getToken(cookie);

    const dummyAuthor = "Alice";
    const newBody = createNewBody();
    const response = await postComment(dummyAuthor, newBody, cookie, token);
    assert.strictEqual(response.status, 302);
    
    const result = getComment(newBody);
    assert.ok(result);
    assert.strictEqual(result.author, author);
});

await test("A logged-in user can see all comments", async() => {
    const author = "Bob";
    const cookie = await login(author, '5678');
    const body1 = createNewBody();
    await postAndGetCommentId(author, body1, cookie);

    const author2 = "Alice";
    const cookie2 = await login(author2, '1234');
    const body2 = createNewBody();
    await postAndGetCommentId(author2, body2, cookie2);
    const response = await fetch('http://localhost:3000/comments', {
        method: 'GET',
        headers: {
            'Cookie': cookie2
        }
    });
    assert.strictEqual(response.status, 200);

    const actual = await response.text();
    
    // 全員分のコメントが見れるかどうか。
    assert.ok(actual.includes(body1));
    assert.ok(actual.includes(body2));
});

async function postAndGetCommentId(author: string, body: string, cookie: string): Promise<number> {
    const postResponse = await postComment(author, body, cookie);
    assert.strictEqual(postResponse.status, 302);

    const result = getComment(body, author);
    assert.ok(result);
    return result.id;
}

function getComment(body: string, author?: string): Comment | undefined {
    const sql = `SELECT * FROM comments WHERE body = ?` + (author ? ` AND author = ?` : '');
    return db.prepare(sql).get(author ? [body, author] : [body]) as Comment | undefined;
}

async function deleteComment(commentId: number, token: string, cookie?: string): Promise<Response> {
    const headers: Record<string, string> = {};
    if (typeof cookie !== 'undefined') {
        headers['Cookie'] = cookie;
    }
    const userResponse = await fetch(`http://localhost:3000/comments/${commentId}/delete`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ token }),
        headers: headers
    });
    return userResponse;
}

async function postComment(author: string, body: string, cookie?: string, token?: string): Promise<Response> {
    const headers: Record<string, string> = {};
    if (typeof cookie !== 'undefined') {
        headers['Cookie'] = cookie;
    }
    const postResponse = await fetch(`http://localhost:3000/comments`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ author, body, token: token ?? '' }),
        headers: headers
    });
    return postResponse;
}

function createNewBody(): string {
    return crypto.randomUUID();
}

async function getToken(cookie?: string): Promise<string> {
    const headers: Record<string, string> = {};
    if (typeof cookie !== 'undefined') {
        headers['Cookie'] = cookie;
    }
    const getResponse = await fetch(`http://localhost:3000/comments`, {
        method: 'GET',
        redirect: 'manual',
        headers: headers
    });
    const responseText = await getResponse.text();
    const regex = /name="token" value="([^"]+)"/;
    const match = regex.exec(responseText);
    if (!match) throw new Error('No token found in response');
    const token = match[1];
    if (!token) throw new Error('No token found');
    return token;
}

async function login(username: string, password: string): Promise<string> {
    const loginResponse = await fetch(`http://localhost:3000/auth/login`, {
        method: 'POST',
        redirect: 'manual',
        body: new URLSearchParams({ username, password })
    });
    const cookieStr = loginResponse.headers.get('set-cookie');
    if (!cookieStr) throw new Error('No set-cookie header found');
    const cookie = cookieStr.split(';')[0];
    if (!cookie) throw new Error('No cookie found');
    return cookie;
}
