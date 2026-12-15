import SiteFooter from '../components/SiteFooter';

export default function SetupRequired() {
  return (
    <div className="flex min-h-screen flex-col px-4">
      <div className="my-auto flex w-full justify-center py-6">
      <div className="card max-w-lg space-y-4 p-6">
        <h1 className="text-xl font-semibold">Connect MyFit Tracker to Supabase</h1>
        <p className="text-sm text-gray-600">
          This app stores all data in your Supabase project. Supabase environment variables are not configured yet.
        </p>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-gray-700">
          <li>Create a project at <span className="font-medium">supabase.com</span>.</li>
          <li>Apply the SQL migrations in <code className="rounded bg-gray-100 px-1">supabase/migrations</code> (see README).</li>
          <li>Copy <code className="rounded bg-gray-100 px-1">.env.example</code> to <code className="rounded bg-gray-100 px-1">.env.local</code> and set
            <code className="rounded bg-gray-100 px-1">VITE_SUPABASE_URL</code> and <code className="rounded bg-gray-100 px-1">VITE_SUPABASE_ANON_KEY</code>.</li>
          <li>Restart the dev server (or redeploy with the variables set).</li>
        </ol>
      </div>
      </div>
      <SiteFooter />
    </div>
  );
}
