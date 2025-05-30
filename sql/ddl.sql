create table "user"
(
    id            uuid                     default uuid_generate_v4() not null
        constraint "PK_cace4a159ff9f2512dd42373760"
            primary key,
    created_at    timestamp with time zone default now()              not null,
    updated_at    timestamp with time zone default now()              not null,
    deleted_at    timestamp with time zone,
    ldap_username varchar(255)                                        not null,
    given_name    varchar(255)                                        not null,
    last_name     varchar(255)                                        not null,
    password      varchar(511)                                        not null
);

alter table "user"
    owner to postgres;

create table chats
(
    id         uuid                     default uuid_generate_v4() not null
        constraint "PK_0117647b3c4a4e5ff198aeb6206"
            primary key,
    created_at timestamp with time zone default now()              not null,
    updated_at timestamp with time zone default now()              not null,
    deleted_at timestamp with time zone,
    name       varchar(255)                                        not null,
    user_id    uuid                                                not null
        constraint "FK_b6c92d818d42e3e298e84d94414"
            references "user"
);

alter table chats
    owner to postgres;

