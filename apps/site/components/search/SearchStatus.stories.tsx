import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SearchStatus } from "./SearchStatus";

// Строка статуса выдачи поиска (ADR-0040, 9 декабря 2026): два шага — по словам и по смыслу — и пометка
// «≈ По смыслу», когда по словам ничего.
const meta = {
  title: "Search/SearchStatus",
  component: SearchStatus,
  args: { lang: "en", onRetry: () => {}, onEdit: () => {} },
  decorators: [
    (Story) => (
      <div className="page">
        <p className="search-status" role="status">
          <Story />
        </p>
      </div>
    ),
  ],
} satisfies Meta<typeof SearchStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Searching: Story = {
  args: {
    status: { kind: "steps", words: 6, meaning: "pending", added: 0 },
  },
};

export const SearchingNothingByWords: Story = {
  args: {
    status: { kind: "steps", words: 0, meaning: "pending", added: 0 },
  },
};

export const Done: Story = {
  args: {
    status: { kind: "steps", words: 6, meaning: "done", added: 15 },
  },
};

export const TimedOut: Story = {
  args: {
    status: { kind: "steps", words: 12, meaning: "slow", added: 0 },
  },
};

export const MeaningUnavailable: Story = {
  args: {
    status: { kind: "steps", words: 12, meaning: "off", added: 0 },
  },
};

export const ClosestInMeaning: Story = {
  args: { status: { kind: "meaning-only" } },
};

export const ClosestInMeaningRu: Story = {
  args: { lang: "ru", status: { kind: "meaning-only" } },
};

export const SearchingRu: Story = {
  args: {
    lang: "ru",
    status: { kind: "steps", words: 6, meaning: "pending", added: 0 },
  },
};
