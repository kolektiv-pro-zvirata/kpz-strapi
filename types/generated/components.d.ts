import type { Schema, Struct } from '@strapi/strapi';

export interface DietFeedbackOption extends Struct.ComponentSchema {
  collectionName: 'components_diet_feedback_options';
  info: {
    description: 'One dietary category offered in the diet check-in dialog (e.g. Vegan), plus the personalized follow-up question shown once a user has already picked it.';
    displayName: 'Diet option';
  };
  attributes: {
    followUpQuestion: Schema.Attribute.String & Schema.Attribute.Required;
    label: Schema.Attribute.String & Schema.Attribute.Required;
    stopAsking: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<false>;
    value: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface LevelReward extends Struct.ComponentSchema {
  collectionName: 'components_level_rewards';
  info: {
    description: "What the user unlocks at this level. Which fields show up depends on typeOfReward, the same conditional pattern as Experience's typeOfExperience.";
    displayName: 'Reward';
  };
  attributes: {
    image: Schema.Attribute.Media<'images'>;
    title: Schema.Attribute.String;
    typeOfReward: Schema.Attribute.Enumeration<['Video', 'Image']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'Video'>;
    video: Schema.Attribute.Media<'videos' | 'files'>;
  };
}

export interface QuizAnswer extends Struct.ComponentSchema {
  collectionName: 'components_quiz_answers';
  info: {
    description: 'A single quiz answer option';
    displayName: 'Answer';
  };
  attributes: {
    isCorrect: Schema.Attribute.Boolean &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<false>;
    text: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface QuizQuestion extends Struct.ComponentSchema {
  collectionName: 'components_quiz_questions';
  info: {
    description: 'A quiz question with its answer options';
    displayName: 'Question';
  };
  attributes: {
    answers: Schema.Attribute.Component<'quiz.answer', true> &
      Schema.Attribute.SetMinMax<
        {
          min: 2;
        },
        number
      >;
    explanation: Schema.Attribute.Text;
    question: Schema.Attribute.String & Schema.Attribute.Required;
  };
}

export interface RecipeCourseTag extends Struct.ComponentSchema {
  collectionName: 'components_recipe_course_tags';
  info: {
    description: 'One meal a recipe is for \u2014 repeatable on Experience so a recipe can be e.g. both Breakfast and Lunch.';
    displayName: 'Course Tag';
  };
  attributes: {
    value: Schema.Attribute.Enumeration<['Breakfast', 'Lunch', 'Dinner']> &
      Schema.Attribute.Required;
  };
}

export interface RecipeNutrientSection extends Struct.ComponentSchema {
  collectionName: 'components_recipe_nutrient_sections';
  info: {
    description: 'One row of the nutrition table (e.g. B\u00EDlkoviny, Sacharidy, Tuky, Vl\u00E1knina, S\u016Fl)';
    displayName: 'Nutrient Section';
  };
  attributes: {
    color: Schema.Attribute.Enumeration<
      ['red', 'blue', 'yellow', 'green', 'purple']
    >;
    label: Schema.Attribute.String & Schema.Attribute.Required;
    unit: Schema.Attribute.String & Schema.Attribute.DefaultTo<'g'>;
    value: Schema.Attribute.Decimal & Schema.Attribute.Required;
  };
}

export interface RecipeNutrition extends Struct.ComponentSchema {
  collectionName: 'components_recipe_nutritions';
  info: {
    description: 'Recipe nutrition facts: total calories, protein, fat, carbs and fiber, plus a dynamic list of nutrient sections. kJ is not stored \u2014 the app computes it from kcal.';
    displayName: 'Nutrition';
  };
  attributes: {
    caloriesKcal: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      >;
    carbsG: Schema.Attribute.Decimal &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      >;
    fatG: Schema.Attribute.Decimal &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      >;
    fiberG: Schema.Attribute.Decimal &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      >;
    proteinG: Schema.Attribute.Decimal &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      >;
    sections: Schema.Attribute.Component<'recipe.nutrient-section', true>;
  };
}

export interface VideoSource extends Struct.ComponentSchema {
  collectionName: 'components_video_sources';
  info: {
    description: "Either a Strapi-hosted video file or a YouTube link, plus a poster shown before playback. Which field shows up depends on type, the same conditional pattern as Experience's typeOfExperience.";
    displayName: 'Video source';
  };
  attributes: {
    file: Schema.Attribute.Media<'videos' | 'files'>;
    poster: Schema.Attribute.Media<'images'>;
    type: Schema.Attribute.Enumeration<['Strapi', 'YouTube']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'Strapi'>;
    youtubeUrl: Schema.Attribute.String;
  };
}

declare module '@strapi/strapi' {
  export module Public {
    export interface ComponentSchemas {
      'diet-feedback.option': DietFeedbackOption;
      'level.reward': LevelReward;
      'quiz.answer': QuizAnswer;
      'quiz.question': QuizQuestion;
      'recipe.course-tag': RecipeCourseTag;
      'recipe.nutrient-section': RecipeNutrientSection;
      'recipe.nutrition': RecipeNutrition;
      'video.source': VideoSource;
    }
  }
}
