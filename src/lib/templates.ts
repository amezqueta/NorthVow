/** Folders each project type starts with. After that they are changed freely. */
export interface Template {
	type: string;
	hint: string;
	folders: { title: string; description: string }[];
}

// type, titles and descriptions go into _projectbook. Only hint is UI text.
export const TEMPLATES: Template[] = [
	{
		type: 'Game', hint: 'To play on mobile, computer or console',
		folders: [
			{ title: 'Vision', description: 'What experience the game aims for and what makes it different' },
			{ title: 'Personas', description: 'Who plays it and what they look for, one folder per persona' },
			{ title: 'Player', description: 'With which controls it is played, when and for how long' },
			{ title: 'Mechanics', description: 'What the player can do and under which rules' },
			{ title: 'World', description: 'Places, characters and story' },
			{ title: 'Economy', description: 'What is earned, what is spent and how the player progresses' },
			{ title: 'Look', description: 'How it looks and how it sounds' },
			{ title: 'Technology', description: 'What it is built with and which technical limits there are' }
		]
	},
	{
		type: 'Web', hint: 'Pages, shops and portals',
		folders: [
			{ title: 'Vision', description: 'Why the site exists and what it must achieve' },
			{ title: 'Personas', description: 'Who visits it and what they come to do, one folder per persona' },
			{ title: 'Pages', description: 'Which pages there are and what can be done on each one' },
			{ title: 'Content', description: 'Which texts, images and data it shows and in what tone' },
			{ title: 'Look', description: 'Colors, type and style of the elements' },
			{ title: 'Technology', description: 'What it is built with and which technical limits there are' }
		]
	},
	{
		type: 'Tool', hint: 'Programs and utilities',
		folders: [
			{ title: 'Vision', description: 'What problem it solves and what makes it better than what already exists' },
			{ title: 'Personas', description: 'Who uses it and in what situation, one folder per persona' },
			{ title: 'Functions', description: 'What the tool does and how it behaves' },
			{ title: 'Screens', description: 'What is seen and how it is operated' },
			{ title: 'Data', description: 'What is stored, where and in what format' },
			{ title: 'Technology', description: 'What it is built with and which technical limits there are' }
		]
	}
];