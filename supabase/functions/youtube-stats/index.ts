import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}
const maxVideos = 200
const videosPerRequest = 50 // YouTube's limit

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

// Returns { views: { [videoId]: number | null } }. A video YouTube does not show publicly is left out.
Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse(405, { error: 'Use POST to get view counts.' })

  const authorization = request.headers.get('Authorization') || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!token) return jsonResponse(401, { error: 'Sign in to see view counts.' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
  if (!supabaseUrl || !supabaseKey) {
    console.error('YouTube stats Supabase authentication configuration is missing.')
    return jsonResponse(500, { error: 'View counts are not configured correctly.' })
  }
  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userError } = await supabase.auth.getUser(token)
  if (userError || !userData.user) return jsonResponse(401, { error: 'Your session has expired. Sign in again.' })

  let body: { ids?: unknown } | null
  try {
    body = await request.json()
  } catch {
    return jsonResponse(400, { error: 'The request body must be valid JSON.' })
  }
  const ids = [...new Set(Array.isArray(body?.ids) ? body.ids : [])]
  if (!ids.length || ids.length > maxVideos || !ids.every((id) => typeof id === 'string' && /^[\w-]{11}$/.test(id))) {
    return jsonResponse(400, { error: `Send between 1 and ${maxVideos} YouTube video ids.` })
  }

  const apiKey = Deno.env.get('YOUTUBE_API_KEY')
  if (!apiKey) return jsonResponse(503, { error: 'Add YOUTUBE_API_KEY to your Supabase secrets to see view counts.' })

  const batches: string[][] = []
  for (let index = 0; index < ids.length; index += videosPerRequest) batches.push(ids.slice(index, index + videosPerRequest) as string[])

  try {
    const responses = await Promise.all(batches.map((batch) => fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${batch.join(',')}`,
      { headers: { 'X-Goog-Api-Key': apiKey }, signal: AbortSignal.timeout(15000) },
    )))

    const views: Record<string, number | null> = {}
    for (const response of responses) {
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        const details = Array.isArray(result?.error?.details) ? result.error.details : []
        const reason = String(details.find((detail: { reason?: string }) => detail?.reason)?.reason || result?.error?.errors?.[0]?.reason || '').slice(0, 100)
        console.error(`YouTube request failed with status ${response.status}${reason ? ` (${reason})` : ''}.`)
        const error = /quota|rateLimit/i.test(reason) || response.status === 429
          ? 'The daily YouTube limit was reached. View counts will work again tomorrow.'
          : response.status === 400 || response.status === 401 || response.status === 403
            ? 'YouTube rejected the API key. Check YOUTUBE_API_KEY in Supabase secrets and that YouTube Data API v3 is enabled.'
            : 'YouTube is not answering right now. Please try again later.'
        return jsonResponse(502, { error })
      }
      for (const video of result?.items ?? []) {
        const count = video?.statistics?.viewCount
        views[video.id] = count === undefined ? null : Number(count)
      }
    }
    return jsonResponse(200, { views })
  } catch {
    console.error('YouTube request could not be completed.')
    return jsonResponse(502, { error: 'YouTube could not be reached. Please try again.' })
  }
})
