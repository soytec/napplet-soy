import { createFileRoute, stripSearchParams, type SearchSchemaInput } from '@tanstack/react-router';
import { z } from 'zod';
import { publicDetailPath } from '@soytec/service-contracts/public-model';
import { Gamegrid, gamegridCatalogSearch, type GamegridSearch } from '@/components/gamegrid';
import { getBrowseGallery } from '@/lib/catalog.functions';
import { gamegridHead } from '@/lib/site-head';

const searchSchema = z.object({
  q: z.string().trim().max(100).catch(''),
  section: z
    .enum(['discover', 'featured', 'liked', 'zapped', 'commented', 'new', 'games', 'continue'])
    .catch('discover'),
  page: z.coerce.number().int().min(1).max(10000).catch(1),
});

export const Route = createFileRoute('/gg')({
  validateSearch: (input: SearchSchemaInput & Partial<GamegridSearch>) => searchSchema.parse(input),
  search: { middlewares: [stripSearchParams({ q: '', section: 'discover', page: 1 })] },
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getBrowseGallery({ data: gamegridCatalogSearch(deps) }),
  head: ({ match, loaderData }) =>
    gamegridHead(
      match.context.clientPolicy.siteOrigin,
      match.search,
      (loaderData?.napplets ?? []).map((item) => ({
        title: item.title,
        path: publicDetailPath(item),
      })),
    ),
  component: GamegridRoute,
});

function GamegridRoute() {
  const initial = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <Gamegrid
      initial={initial}
      search={search}
      update={(patch) => {
        void navigate({
          search: (previous) => ({ ...previous, page: 1, ...patch }),
          resetScroll: false,
        });
      }}
    />
  );
}
