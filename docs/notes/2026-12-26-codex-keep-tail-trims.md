# Keep video tail trims on editor exit

Trimming a ten-second clip to six seconds and cutting at six seconds then
removing the last piece both leave a single clip at normal speed. Exit
cleanup mistook each for the original clip and deleted the edit and its edge.

The seed copies sourceDuration directly into sourceOut, so cleanup can
compare them exactly. Keep the existing speed tolerance. Keep populated
edits when the duration is unknown and still remove untouched empty seeds.

On the original store, three of five graphStore.tailTrims tests failed.
Both shortened clips and a populated clip with unknown duration disappeared
on exit. Both untouched cases passed. All five pass with the fix, including
reopening the same edit and checking the source and unrelated graph data.
